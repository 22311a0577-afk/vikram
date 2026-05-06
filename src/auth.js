const jwt = require('jsonwebtoken');
const { prisma } = require('./db');

const JWT_SECRET = process.env.JWT_SECRET || 'dev-insecure-secret-change-me';
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '7d';

function signToken(user) {
  return jwt.sign(
    { sub: user.id, email: user.email, role: user.role, name: user.name },
    JWT_SECRET,
    { expiresIn: JWT_EXPIRES_IN }
  );
}

async function authenticate(req, res, next) {
  try {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) return res.status(401).json({ error: 'Missing token' });
    const payload = jwt.verify(token, JWT_SECRET);
    const user = await prisma.user.findUnique({ where: { id: payload.sub } });
    if (!user) return res.status(401).json({ error: 'Invalid token' });
    req.user = { id: user.id, email: user.email, role: user.role, name: user.name };
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'Unauthorized' });
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Forbidden: insufficient role' });
    }
    next();
  };
}

// Ensure user is a member of the project (or ADMIN)
async function requireProjectAccess(req, res, next) {
  try {
    const projectId = req.params.projectId || req.params.id || req.body.projectId;
    if (!projectId) return res.status(400).json({ error: 'projectId required' });

    const project = await prisma.project.findUnique({
      where: { id: projectId },
      include: { members: true },
    });
    if (!project) return res.status(404).json({ error: 'Project not found' });

    const isAdmin = req.user.role === 'ADMIN';
    const isOwner = project.ownerId === req.user.id;
    const isMember = project.members.some((m) => m.userId === req.user.id);

    if (!isAdmin && !isOwner && !isMember) {
      return res.status(403).json({ error: 'Forbidden: not a project member' });
    }
    req.project = project;
    req.isProjectAdmin = isAdmin || isOwner;
    next();
  } catch (err) {
    next(err);
  }
}

module.exports = { signToken, authenticate, requireRole, requireProjectAccess, JWT_SECRET };
