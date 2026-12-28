// Stale-while-revalidate for message lists and messages, by wrapping the global rl.fetchJSON.
(rl => {
	const PREFIX = 'cache-browser:',
		RELOAD = '[data-i18n="[title]MESSAGE_LIST/BUTTON_RELOAD"]',
		network = rl.fetchJSON,
		fresh = new Map(),
		MAX_BODIES = 500,
		MAX_BODY_CHARS = 1000000,

		ourKeys = () => Object.keys(localStorage).filter(k => k.startsWith(PREFIX)),
		// message bodies do not fit into localStorage
		open = () => new Promise((resolve, reject) => {
			const request = indexedDB.open('cache-browser', 1);
			request.onupgradeneeded = () => request.result.createObjectStore('bodies').createIndex('time', 'time');
			request.onsuccess = () => resolve(request.result);
			request.onerror = () => reject(request.error);
		}),
		database = open().catch(e => console.warn('cache-browser', e)),
		// resolves to undefined when the browser refuses IndexedDB
		bodies = async (mode, action) => {
			const db = await database;
			return db && new Promise(resolve => {
				const tx = db.transaction('bodies', mode),
					request = action(tx.objectStore('bodies'));
				tx.oncomplete = () => resolve(request?.result);
				tx.onabort = () => resolve(console.warn('cache-browser', tx.error));
			});
		},

		wipeLists = () => {
			fresh.clear();
			ourKeys().forEach(k => localStorage.removeItem(k));
		},
		wipe = () => {
			wipeLists();
			return bodies('readwrite', store => store.clear());
		},
		// every key that starts with the given parts
		startingWith = parts => IDBKeyRange.bound(parts, [...parts, []]),
		forget = postData => {
			const account = rl.settings.get('accountHash'),
				folder = postData.folder ?? postData.fromFolder;
			return folder && bodies('readwrite', store => {
				postData.uids
					? String(postData.uids).split(',').forEach(uid => store.delete(startingWith([account, folder, +uid])))
					: store.delete(startingWith([account, folder]));
			});
		},

		// apply read, star and tag changes to the saved lists
		patchLists = postData => {
			const prefix = PREFIX + rl.settings.get('accountHash') + ':',
				uids = postData.uids && String(postData.uids).split(',').map(Number),
				flag = {
					MessageSetSeen: '\\seen',
					MessageSetSeenToAll: '\\seen',
					MessageSetFlagged: '\\flagged',
					MessageSetDeleted: '\\deleted',
					MessageSetKeyword: postData.keyword?.toLowerCase()
				}[postData.Action],
				set = !!+postData.setAction;
			fresh.clear();
			flag && ourKeys().filter(key => key.startsWith(prefix)
				&& JSON.parse(key.slice(prefix.length))[0] === postData.folder
			).forEach(key => {
				const data = JSON.parse(localStorage.getItem(key)),
					folder = data.Result.folder;
				data.Result['@Collection'].forEach(item => {
					if ('\\seen' === flag && set && item.threadUnseen) {
						item.threadUnseen = item.threadUnseen.filter(uid => uids && !uids.includes(uid));
					}
					if (uids && !uids.includes(item.uid)) {
						return;
					}
					if (set !== item.flags.includes(flag)) {
						item.flags = set ? [...item.flags, flag] : item.flags.filter(f => f !== flag);
						'\\seen' === flag && folder && (folder.unreadEmails += set ? -1 : 1);
					}
				});
				save(key, data);
			});
		},

		saveBody = async (key, data) => {
			if (!data?.Result || !rl.settings.get('accountSignMe') || JSON.stringify(data).length > MAX_BODY_CHARS) {
				return;
			}
			await bodies('readwrite', store => {
				store.put({ time: Date.now(), data }, key);
				const count = store.count();
				count.onsuccess = () => {
					let excess = count.result - MAX_BODIES;
					excess > 0 && (store.index('time').openCursor().onsuccess = e => {
						const cursor = e.target.result;
						if (cursor && excess-- > 0) {
							cursor.delete();
							cursor.continue();
						}
					});
				};
			});
		},

		message = async (url, init, [folder, uid, threaded]) => {
			const key = [rl.settings.get('accountHash'), folder, uid, threaded],
				stored = (await bodies('readonly', store => store.get(key)))?.data;
			// the client aborts this request when another message is opened
			if (init?.signal?.aborted) {
				throw new DOMException('Aborted', 'AbortError');
			}
			const request = network(url, stored ? { headers: { ...init?.headers } } : init)
				.then(data => {
					saveBody(key, data);
					return data;
				});
			if (!stored) {
				return request;
			}
			request.catch(e => console.warn('cache-browser', e));
			console.info('cache-browser: showing the saved message', folder, uid);
			// the saved flags are old; without them the client keeps those of the list row
			const { flags, ...result } = stored.Result;
			return { ...stored, Result: result };
		},

		// the parameters of a GET request are base64 encoded JSON at the end of its URL
		urlParams = (action, url) => {
			const match = new RegExp(action + '/.*/([\\w-]+)$').exec(url);
			return match && JSON.parse(new TextDecoder().decode(Uint8Array.from(
				atob(match[1].replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))));
		},
		listParams = (url, postData) => postData
			? ('MessageList' === postData.Action ? postData : null)
			: urlParams('MessageList', url),

		// hash and uidNext change with the folder, so they are not part of the identity
		cacheKey = p => PREFIX + rl.settings.get('accountHash') + ':' + JSON.stringify(
			[p.folder, p.offset, p.limit, p.sort, p.search, p.useThreads || 0, p.threadAlgorithm || '', p.threadUid || 0]),

		visible = data => {
			const r = data.Result;
			return JSON.stringify([r['@Collection'], r.totalEmails, r.folder?.unreadEmails]);
		},

		save = (key, data) => {
			const value = JSON.stringify(data);
			console.info('cache-browser: saving a list,', value.length, 'characters');
			try {
				localStorage.setItem(key, value);
			} catch (e) {
				ourKeys().forEach(k => localStorage.removeItem(k));
				try { localStorage.setItem(key, value); } catch (e2) { console.warn('cache-browser', e2); }
			}
		};

	rl.fetchJSON = (url, init, postData) => {
		if ('Logout' === postData?.Action || /\bLogout\b/.test(url)) {
			return wipe().then(() => network(url, init, postData));
		}
		// a saved list would still show messages that left the folder
		if (/^(MessageDelete|MessageMove|FolderClear)/.test(postData?.Action)) {
			wipeLists();
			forget(postData);
		} else if (/^MessageSet/.test(postData?.Action)) {
			patchLists(postData);
		}
		const opened = !postData && urlParams('/Message', url);
		if (opened) {
			return rl.settings.get('accountSignMe') ? message(url, init, opened) : network(url, init);
		}
		const params = listParams(url, postData);
		if (!params) {
			return network(url, init, postData);
		}
		if (!rl.settings.get('accountSignMe')) {
			console.info('cache-browser: off, "remember me" is not set');
			wipe();
			return network(url, init, postData);
		}

		const key = cacheKey(params),
			next = fresh.get(key);
		if (next) {
			fresh.delete(key);
			return Promise.resolve(next);
		}

		let stored = null;
		try { stored = JSON.parse(localStorage.getItem(key)); } catch (e) { localStorage.removeItem(key); }

		// postData is mutated by rl.fetch and init carries the caller's abort signal
		const request = network(url, stored ? { headers: { ...init?.headers } } : init, postData && { ...postData })
			.then(data => {
				data?.Result && rl.settings.get('accountSignMe') && save(key, data);
				return data;
			});

		if (!stored) {
			return request;
		}

		request.then(data => {
			if (data?.Result && visible(data) !== visible(stored)) {
				fresh.set(key, data);
				setTimeout(() => document.querySelector(RELOAD)?.click(), 50);
			}
		}).catch(e => console.warn('cache-browser', e));

		console.info('cache-browser: showing the saved list of', params.folder);
		// An old epoch makes the client treat this as cached and keep its folder state
		return Promise.resolve({ ...stored, epoch: 1 });
	};
})(window.rl);
