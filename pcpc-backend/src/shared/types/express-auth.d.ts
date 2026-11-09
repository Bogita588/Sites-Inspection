export interface AuthContext {
  userId: string;
  organisationId: string;
  email: string;
  fullName: string;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}
