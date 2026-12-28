<?php

class CacheBrowserPlugin extends \RainLoop\Plugins\AbstractPlugin
{
	const
		NAME        = 'Cache Browser',
		VERSION     = '0.2.1', // x-release-please-version
		AUTHOR      = 'non7top',
		URL         = 'https://github.com/non7top/snappymail-cache-browser',
		LICENSE     = 'Apache-2.0',
		REQUIRED    = '2.36.0',
		CATEGORY    = 'Cache',
		DESCRIPTION = 'Show lists and opened messages instantly from the browser cache when "remember me" is on.';

	public function Init(): void
	{
		$this->addJs('cache-browser.js');
	}
}
