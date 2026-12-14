import jwt from 'jsonwebtoken';

export function requireAuth(req, res, next) {
  const token = req.cookies.pco_auth;
  if (!token) return res.status(401).json({ error: 'Not authenticated' });

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user = decoded;
    next();
  } catch (err) {
    res.status(401).json({ error: 'Invalid session' });
  }
}

export function requireAdmin(req, res, next) {
  requireAuth(req, res, () => {
    if (!req.user?.isAppAdmin) {
      return res.status(403).json({ error: 'Access denied. App Admin required.' });
    }
    next();
  });
}
