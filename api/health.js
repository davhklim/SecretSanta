// GET /api/health: shows whether a database is connected (variable names only, never secrets).
const { store, storageInfo, send } = require('./_lib');

module.exports = async (req, res) => {
  const info = storageInfo();
  let ok = false;
  let error = null;
  if (info.mode !== 'missing') {
    try {
      await store.set('ss:health', new Date().toISOString());
      ok = (await store.get('ss:health')) !== null;
    } catch (e) {
      error = e.message;
    }
  }
  send(res, ok ? 200 : 503, {
    ok,
    ...info,
    adminKeySet: Boolean(process.env.ADMIN_KEY),
    error,
    hint: ok
      ? 'Database connected.'
      : info.mode === 'missing'
      ? 'No Redis variables found. In Vercel: Storage > connect an Upstash Redis (or Redis) database to this project, then redeploy.'
      : 'Redis variables found but the connection failed. Check the database is active and redeploy.',
  });
};
