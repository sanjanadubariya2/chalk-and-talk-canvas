package com.chalkandtalk.identity.internal;

import com.chalkandtalk.identity.api.AuthenticatedUser;
import com.chalkandtalk.identity.api.CurrentUser;
import com.chalkandtalk.shared.api.ApiException;
import com.chalkandtalk.shared.api.ErrorCode;
import java.util.UUID;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;

/** {@link CurrentUser} backed by the Spring Security context restored from the session. */
@Component
class SecurityContextCurrentUser implements CurrentUser {

  @Override
  public UUID requireId() {
    Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
    if (authentication != null
        && authentication.isAuthenticated()
        && authentication.getPrincipal() instanceof AuthenticatedUser user) {
      return user.id();
    }
    throw new ApiException(ErrorCode.UNAUTHENTICATED, "Authentication is required.");
  }
}
