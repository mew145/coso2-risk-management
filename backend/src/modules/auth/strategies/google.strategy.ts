import passport from 'passport';
import { Strategy as GoogleStrategy } from 'passport-google-oauth20';
import { env } from '../../../config/env.js';
import { handleOAuthLogin } from './oauth-helpers.js';

/**
 * Passport GoogleStrategy — OAuth con Google.
 * Solo se registra si las credenciales están configuradas.
 */
if (env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET) {
  passport.use(
    new GoogleStrategy(
      {
        clientID: env.GOOGLE_CLIENT_ID,
        clientSecret: env.GOOGLE_CLIENT_SECRET,
        callbackURL: env.GOOGLE_CALLBACK_URL ?? '/api/v1/auth/google/callback',
        passReqToCallback: true,
      },
      async (req, _accessToken, _refreshToken, profile, done) => {
        try {
          const email =
            profile.emails?.[0]?.value;

          if (!email) {
            return done(
              new Error('No se pudo obtener el correo electrónico de Google'),
            );
          }

          const tokenPair = await handleOAuthLogin(
            {
              provider: 'GOOGLE',
              providerAccountId: profile.id,
              email,
              displayName: profile.displayName,
              avatarUrl: profile.photos?.[0]?.value,
            },
            {
              ipAddress: req.ip,
              deviceInfo: req.headers['user-agent'] ?? undefined,
            },
          );

          return done(null, tokenPair as unknown as Express.User);
        } catch (err) {
          return done(err as Error);
        }
      },
    ),
  );
}

export default passport;
