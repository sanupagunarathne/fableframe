import { createApp } from './app.ts';
import { config } from './config.ts';
import { pruneCache } from './cache.ts';

// Loopback only: the app is never exposed to the network.
createApp().listen(config.port, '127.0.0.1', () => {
  console.log(`Fableframe backend on http://127.0.0.1:${config.port}`);
  void pruneCache().then((n) => n && console.log(`Removed ${n} expired cache files`));
});
