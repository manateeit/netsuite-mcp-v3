import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { getConfig } from '../../utils/config.js';

export interface AuthenticatedRequest extends Request {
  user?: {
    id: string;
    email?: string;
    permissions?: string[];
  };
}

// Simple API key authentication
export const apiKeyAuth = (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
  const config = getConfig();
  const apiKeyHeader = config.security.apiKeys.headerName || 'X-API-Key';
  const providedApiKey = req.headers[apiKeyHeader.toLowerCase()] as string;
  
  // For development, allow a simple API key
  const validApiKey = process.env.API_KEY || 'dev-api-key';
  
  if (!providedApiKey) {
    res.status(401).json({
      success: false,
      error: 'API key is required',
      headers: { required: apiKeyHeader }
    });
    return;
  }
  
  if (providedApiKey !== validApiKey) {
    res.status(401).json({
      success: false,
      error: 'Invalid API key'
    });
    return;
  }
  
  // Set basic user info for API key auth
  req.user = {
    id: 'api-user',
    permissions: ['read', 'write'] // Basic permissions for API key users
  };
  
  next();
};

// JWT authentication
export const jwtAuth = (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
  const config = getConfig();
  const authHeader = req.headers.authorization;
  
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({
      success: false,
      error: 'Bearer token is required'
    });
    return;
  }
  
  const token = authHeader.substring(7); // Remove 'Bearer ' prefix
  
  try {
    const decoded = jwt.verify(token, config.security.jwt.secret) as any;
    
    req.user = {
      id: decoded.sub || decoded.userId,
      email: decoded.email,
      permissions: decoded.permissions || []
    };
    
    next();
  } catch (error) {
    if (error instanceof jwt.TokenExpiredError) {
      res.status(401).json({
        success: false,
        error: 'Token has expired'
      });
    } else if (error instanceof jwt.JsonWebTokenError) {
      res.status(401).json({
        success: false,
        error: 'Invalid token'
      });
    } else {
      res.status(500).json({
        success: false,
        error: 'Authentication error'
      });
    }
  }
};

// Main authentication middleware that tries multiple methods
export const authMiddleware = (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
  const config = getConfig();
  
  // Check if authentication is disabled in development
  if (process.env.NODE_ENV === 'development' && process.env.DISABLE_AUTH === 'true') {
    req.user = {
      id: 'dev-user',
      permissions: ['read', 'write', 'admin']
    };
    next();
    return;
  }
  
  // Try JWT first
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    jwtAuth(req, res, next);
    return;
  }
  
  // Try API key
  if (config.security.apiKeys.enabled) {
    const apiKeyHeader = config.security.apiKeys.headerName.toLowerCase();
    if (req.headers[apiKeyHeader]) {
      apiKeyAuth(req, res, next);
      return;
    }
  }
  
  // No valid authentication method found
  res.status(401).json({
    success: false,
    error: 'Authentication required',
    supportedMethods: {
      jwt: 'Bearer token in Authorization header',
      apiKey: config.security.apiKeys.enabled ? `API key in ${config.security.apiKeys.headerName} header` : 'Disabled'
    }
  });
};

// Permission checking middleware
export const requirePermission = (permission: string) => {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({
        success: false,
        error: 'Authentication required'
      });
      return;
    }
    
    if (!req.user.permissions?.includes(permission) && !req.user.permissions?.includes('admin')) {
      res.status(403).json({
        success: false,
        error: `Permission '${permission}' is required`,
        userPermissions: req.user.permissions
      });
      return;
    }
    
    next();
  };
};

// User ownership middleware (ensures user can only access their own resources)
export const requireOwnership = (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
  const { userId } = req.params;
  
  if (!req.user) {
    res.status(401).json({
      success: false,
      error: 'Authentication required'
    });
    return;
  }
  
  // Admin users can access any resource
  if (req.user.permissions?.includes('admin')) {
    next();
    return;
  }
  
  // Check if user is accessing their own resources
  if (userId && userId !== req.user.id) {
    res.status(403).json({
      success: false,
      error: 'Access denied: can only access your own resources'
    });
    return;
  }
  
  next();
};

// Generate JWT token helper
export const generateToken = (userId: string, email?: string, permissions?: string[]): string => {
  const config = getConfig();
  
  const payload = {
    sub: userId,
    email,
    permissions: permissions || ['read'],
    iat: Math.floor(Date.now() / 1000)
  };
  
  const options: jwt.SignOptions = {
    expiresIn: config.security.jwt.expiresIn,
    issuer: 'netsuite-mcp-server',
    audience: 'netsuite-api-clients'
  };
  
  return jwt.sign(payload, config.security.jwt.secret, options);
};

// Verify and refresh token helper
export const refreshToken = (token: string): string | null => {
  const config = getConfig();
  
  try {
    const decoded = jwt.verify(token, config.security.jwt.secret) as any;
    
    // Generate new token with same claims
    return generateToken(decoded.sub, decoded.email, decoded.permissions);
  } catch (error) {
    return null;
  }
};