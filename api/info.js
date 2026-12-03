// Vercel Serverless Function: /api/info
// Returns 200 OK so Vercel deployments never log a 404 when clients probe for local WebSocket mode.
module.exports = (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    ok: true,
    wsEnabled: false,
    isCloud: true
  });
};
