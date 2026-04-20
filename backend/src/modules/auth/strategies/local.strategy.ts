import passport from 'passport';
import { Strategy as LocalStrategy } from 'passport-local';
import { authService } from '../auth.service.js';

/**
 * Passport LocalStrategy — autenticación por email/contraseña.
 * Delega la validación completa al AuthService (incluye bloqueo de cuenta).
 */
passport.use(
  new LocalStrategy(
    {
      usernameField: 'email',
      passwordField: 'password',
      passReqToCallback: true,
    },
    async (req, email, password, done) => {
      try {
        const sessionInfo = {
          ipAddress: req.ip,
          deviceInfo: req.headers['user-agent'] ?? undefined,
        };
        const tokenPair = await authService.login(email, password, sessionInfo);
        // Pass the token pair as the "user" object for the route handler
        return done(null, tokenPair as unknown as Express.User);
      } catch (err) {
        return done(err);
      }
    },
  ),
);

export default passport;
