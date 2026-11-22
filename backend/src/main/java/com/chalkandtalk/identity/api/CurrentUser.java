package com.chalkandtalk.identity.api;

import java.util.UUID;

/**
 * Access to the authenticated user of the current request. Other modules use it to enforce
 * owner-only access (architecture section 6) and never read the security context themselves.
 */
public interface CurrentUser {

  /**
   * The ID of the authenticated user.
   *
   * @throws com.chalkandtalk.shared.api.ApiException with {@code UNAUTHENTICATED} if the request
   *     has no authenticated application user
   */
  UUID requireId();
}
