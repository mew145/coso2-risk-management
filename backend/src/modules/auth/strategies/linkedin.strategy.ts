import passport from 'passport';
// @ts-expect-error — passport-linkedin-oauth2 has no type declarations
import { Strategy as LinkedInStrategy } from 'passport-linkedin-oauth2';
import { env } from '../../../config/env.js';
import { handleOAuthLogin } from './oauth-helpers.js';

/**
 * Passport LinkedInStrategy — OAuth con LinkedIn.
 * Solo se registra si las credenciales están configuradas.
 */
if (env.LINKEDIN_CLIENT_ID && env.LINKEDIN_CLIENT_SECRET) {
  passport.use(
    new LinkedInStrategy(
      {
        clientID: env.LINKEDIN_CLIENT_ID,
        clientSecret: env.LINKEDIN_CLIENT_SECRET,
        callbackURL:
          env.LINKEDIN_CALLBACK_URL ?? '/api/v1/auth/linkedin/callback',
        scope: ['r_liteprofile', 'r_emailaddress'],
        passReqToCallback: true,
      },
      async (
        req: Express.Request,
        _accessToken: string,
        _refreshToken: string,
        profile: {
          id: string;
          displayName?: string;
          emails?: { value: string }[];
        },
        done: (err: Error | null, user?: unknown) => void,
      ) => {
        try {
          const email = profile.emails?.[0]?.value;

          if (!email) {
            return done(
              new Error(
                'No se pudo obtener el correo electrónico de LinkedIn',
              ),
            );
          }

          const tokenPair = await handleOAuthLogin(
            {
              provider: 'LINKEDIN',
              providerAccountId: profile.id,
              email,
              displayName: profile.displayName,
            },
            {
              ipAddress: (req as { ip?: string }).ip,
              deviceInfo:
                (req as { headers?: Record<string, string> }).headers?.[
                  'user-agent'
                ] ?? undefined,
            },
          );

          return done(null, tokenPair);
        } catch (err) {
          return done(err as Error);
        }
      },
    ),
  );
}

export default passport;
