const puppeteer = require('/project/node_modules/puppeteer');

const URL = 'http://web:8000/';
const sleep = ms => new Promise(r => setTimeout(r, ms));
let failed = 0;
const check = (name, ok, extra = '') => {
	ok || ++failed;
	console.log(`${ok ? 'PASS' : 'FAIL'} ${name} ${extra}`);
};
const cached = page => page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('cache-browser:')).length);
const savedBodies = page => page.evaluate(() => new Promise(resolve => {
	const open = indexedDB.open('cache-browser');
	open.onsuccess = () => {
		const count = open.result.transaction('bodies').objectStore('bodies').count();
		count.onsuccess = () => resolve(count.result);
	};
}));
const openMessage = (page, subject) => page.evaluate(s => [...document.querySelectorAll('.messageListItem .subjectParent, .messageListItem .subject')]
	.find(e => e.textContent.includes(s)).click(), subject);
// the body is rendered inside the message view, not in the list
const waitBody = (page, subject, timeout = 20000) => waitText(page, 'Text of ' + subject, timeout);
const rowUnseen = (page, subject) => page.evaluate(s => [...document.querySelectorAll('.messageListItem')]
	.find(e => e.textContent.includes(s))?.classList.contains('unseen'), subject);
const savedSeen = (page, subject) => page.evaluate(s => Object.keys(localStorage).filter(k => k.startsWith('cache-browser:'))
	.flatMap(k => JSON.parse(localStorage.getItem(k)).Result['@Collection'])
	.filter(m => m.subject === s).every(m => m.flags.includes('\\seen')), subject);
const waitText = (page, text, timeout = 20000) =>
	page.waitForFunction(t => document.body.innerText.includes(t), { timeout }, text).then(() => true, () => false);

async function login(browser, remember) {
	const context = await browser.createBrowserContext();
	const page = await context.newPage();
	page.on('pageerror', e => console.log('page error:', e.message));
	await page.goto(URL, { waitUntil: 'domcontentloaded' });
	await page.waitForSelector('input[type=password]', { visible: true });
	await page.type('input[name=Email]', 'test@example.test');
	await page.type('input[type=password]', 'pass');
	if (remember) {
		await page.evaluate(() => [...document.querySelectorAll('.e-checkbox, label')]
			.find(e => /remember/i.test(e.textContent)).click());
	}
	await page.keyboard.press('Enter');
	// first login asks for a name; save one so the dialog stays away
	await sleep(4000);
	if (await page.$('dialog[open] input')) {
		await page.type('dialog[open] input', 'Test');
		await page.evaluate(() => [...document.querySelectorAll('dialog[open] footer a, dialog[open] footer button')]
			.find(e => /save/i.test(e.textContent)).click());
	}
	const listed = await waitText(page, 'Seed message 5');
	check(`login (remember=${remember})`, listed);
	listed || await page.screenshot({ path: '/shots/login.png' });
	await sleep(1500);
	return page;
}

(async () => {
	const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox'] });
	const mode = process.argv[2];

	if ('first' === mode) {
		const plain = await login(browser, false);
		await openMessage(plain, 'Seed message 4');
		check('message opens without remember me', await waitBody(plain, 'Seed message 4'));
		await sleep(1000);
		check('nothing stored without remember me', 0 === await cached(plain) && 0 === await savedBodies(plain));
	}

	const page = await login(browser, true);
	await page.click('[data-i18n="[title]MESSAGE_LIST/BUTTON_RELOAD"]');
	await sleep(2000);
	check('list stored with remember me', 0 < await cached(page), `(${await cached(page)})`);

	await openMessage(page, 'Seed message 3');
	check('message opens', await waitBody(page, 'Seed message 3'));
	await sleep(1000);
	check('message body stored', 1 === await savedBodies(page), `(${await savedBodies(page)})`);
	// the client marks a message as read a few seconds after it is opened
	await sleep(7000);
	check('opened message is read in the list', false === await rowUnseen(page, 'Seed message 3'));
	check('and in the saved list', await savedSeen(page, 'Seed message 3'));

	// Hold back the server's list answer: whatever shows meanwhile came from storage
	await page.setRequestInterception(true);
	let delay = 8000;
	page.on('request', async r => {
		const list = r.url().includes('MessageList') || (r.postData() || '').includes('"MessageList"');
		const body = r.url().includes('/Message/');
		(list || body) && await sleep(delay);
		r.continue();
	});
	const started = Date.now();
	await page.reload({ waitUntil: 'domcontentloaded' });
	const shown = await waitText(page, 'Seed message 5', 6000);
	check('saved list shown before the server answers', shown, `(${Date.now() - started} ms)`);
	await page.screenshot({ path: '/shots/cached.png' });

	const clicked = Date.now();
	await openMessage(page, 'Seed message 3');
	check('saved message shown before the server answers', await waitBody(page, 'Seed message 3', 5000), `(${Date.now() - clicked} ms)`);
	await sleep(500);
	check('saved message does not turn the row unread', false === await rowUnseen(page, 'Seed message 3'));
	await page.screenshot({ path: '/shots/body.png' });

	const imapAppend = await new Promise(resolve => {
		const net = require('tls'), socket = net.connect({ host: 'dovecot', port: 993, rejectUnauthorized: false });
		const msg = 'From: a@example.test\r\nSubject: Arrived later\r\n\r\nx\r\n';
		let step = 0;
		setTimeout(() => resolve(false), 10000);
		socket.on('data', d => {
			const s = d.toString();
			if (0 === step) { socket.write('1 LOGIN test@example.test pass\r\n'); step = 1; }
			else if (1 === step && /^1 OK/m.test(s)) { socket.write(`2 APPEND INBOX {${msg.length}}\r\n`); step = 2; }
			else if (2 === step && s.startsWith('+')) { socket.write(msg + '\r\n'); step = 3; }
			else if (3 === step && /^2 /m.test(s)) { socket.end(); resolve(/^2 OK/m.test(s)); }
		});
	});
	check('new message appended', imapAppend);
	delay = 2000;
	await page.reload({ waitUntil: 'domcontentloaded' });
	check('old list first', await waitText(page, 'Seed message 5', 1800));
	check('then updated with the new message', await waitText(page, 'Arrived later', 15000));
	await page.screenshot({ path: '/shots/updated.png' });

	delay = 0;
	await sleep(1500);
	await page.evaluate(() => rl.fetchJSON('./?/Json/&q[]=/0/', {}, { Action: 'MessageSetSeen' }).catch(() => 0));
	check('saved lists kept after marking as read', 0 < await cached(page));
	await page.evaluate(() => rl.fetchJSON('./?/Json/&q[]=/0/', {}, { Action: 'MessageDelete' }).catch(() => 0));
	check('saved lists dropped after a delete', 0 === await cached(page));
	await page.evaluate(() => rl.fetchJSON('./?/Json/&q[]=/0/', {}, { Action: 'MessageDelete', folder: 'INBOX', uids: '3' }).catch(() => 0));
	await sleep(500);
	check('saved body dropped after deleting that message', 0 === await savedBodies(page), `(${await savedBodies(page)})`);
	await openMessage(page, 'Seed message 2');
	await waitBody(page, 'Seed message 2');
	await sleep(1000);
	check('another body stored', 0 < await savedBodies(page));
	await page.click('[data-i18n="[title]MESSAGE_LIST/BUTTON_RELOAD"]');
	await sleep(2000);
	check('list stored again', 0 < await cached(page));
	await page.evaluate(() => rl.app.logout());
	await sleep(3000);
	check('storage wiped on logout', 0 === await cached(page) && 0 === await savedBodies(page));

	await browser.close();
	process.exit(failed ? 1 : 0);
})();
