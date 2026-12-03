import "express"

declare global {
  namespace Express {
    interface Request {
      /** Set by `authenticate` once the access token is verified. */
      auth?: {
        userId: string
        roles: string[]
        sessionId: string
      }
    }
  }
}
