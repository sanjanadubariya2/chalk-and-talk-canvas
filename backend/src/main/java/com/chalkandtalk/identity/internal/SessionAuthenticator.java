package com.chalkandtalk.identity.internal;

import com.chalkandtalk.identity.api.AuthenticatedUser;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.util.List;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.core.context.SecurityContextHolderStrategy;
import org.springframework.security.web.authentication.logout.CompositeLogoutHandler;
import org.springframework.security.web.authentication.logout.LogoutHandler;
import org.springframework.security.web.authentication.logout.SecurityContextLogoutHandler;
import org.springframework.security.web.authentication.session.ChangeSessionIdAuthenticationStrategy;
import org.springframework.security.web.authentication.session.CompositeSessionAuthenticationStrategy;
import org.springframework.security.web.authentication.session.SessionAuthenticationStrategy;
import org.springframework.security.web.context.SecurityContextRepository;
import org.springframework.security.web.csrf.CsrfAuthenticationStrategy;
import org.springframework.security.web.csrf.CsrfLogoutHandler;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.security.web.csrf.CsrfTokenRepository;
import org.springframework.stereotype.Component;

/**
 * Starts and ends the server-side session for the JSON login, register and logout endpoints. This
 * is what Spring Security's form login would do, applied to a JSON API: session fixation
 * protection, CSRF token rotation and an explicit save of the security context.
 */
@Component
public class SessionAuthenticator {

  private final SecurityContextHolderStrategy contextHolder =
      SecurityContextHolder.getContextHolderStrategy();
  private final SecurityContextRepository contextRepository;
  private final SessionAuthenticationStrategy sessionStrategy;
  private final LogoutHandler logoutHandler;

  SessionAuthenticator(
      SecurityContextRepository contextRepository, CsrfTokenRepository csrfTokenRepository) {
    this.contextRepository = contextRepository;
    this.sessionStrategy =
        new CompositeSessionAuthenticationStrategy(
            List.of(
                new ChangeSessionIdAuthenticationStrategy(),
                new CsrfAuthenticationStrategy(csrfTokenRepository)));
    this.logoutHandler =
        new CompositeLogoutHandler(
            new SecurityContextLogoutHandler(), new CsrfLogoutHandler(csrfTokenRepository));
  }

  /** Logs {@code user} in: rotates the session ID and the CSRF token, then stores the context. */
  public void logIn(AppUser user, HttpServletRequest request, HttpServletResponse response) {
    Authentication authentication =
        UsernamePasswordAuthenticationToken.authenticated(
            new AuthenticatedUser(user.getId(), user.getEmail()),
            null,
            List.of(new SimpleGrantedAuthority("ROLE_" + user.getRole().name())));
    sessionStrategy.onAuthentication(authentication, request, response);

    SecurityContext context = contextHolder.createEmptyContext();
    context.setAuthentication(authentication);
    contextHolder.setContext(context);
    contextRepository.saveContext(context, request, response);

    // The CSRF strategy discarded the old token. Loading the new one writes a fresh XSRF-TOKEN
    // cookie in this response, so the client can make its next state-changing call directly.
    if (request.getAttribute(CsrfToken.class.getName()) instanceof CsrfToken token) {
      token.getToken();
    }
  }

  /** Invalidates the session, clears the security context and removes the CSRF cookie. */
  public void logOut(HttpServletRequest request, HttpServletResponse response) {
    logoutHandler.logout(request, response, contextHolder.getContext().getAuthentication());
  }
}
