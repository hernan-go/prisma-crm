export type PortalSession =
  | { authenticated: false; csrf: string }
  | {
      authenticated: true;
      identity: { displayName: string; context: 'facilitator' | 'participant' };
      expiresAt: number;
    };
export type PortalState =
  | { kind: 'anonymous'; csrf: string }
  | {
      kind: 'authenticated';
      identity: { displayName: string; context: 'facilitator' | 'participant' };
      expiresAt: number;
    }
  | {
      kind:
        | 'loading'
        | 'expired'
        | 'conflict'
        | 'unavailable'
        | 'denied'
        | 'error'
        | 'attempt'
        | 'rateLimited';
    };
