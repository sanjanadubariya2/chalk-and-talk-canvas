package com.chalkandtalk.identity.web;

import com.chalkandtalk.identity.api.CurrentUser;
import com.chalkandtalk.identity.internal.AccountService;
import com.chalkandtalk.identity.internal.AppUser;
import com.chalkandtalk.identity.internal.LoginRateLimiter;
import com.chalkandtalk.identity.internal.SessionAuthenticator;
import com.chalkandtalk.identity.web.AuthDtos.LoginRequest;
import com.chalkandtalk.identity.web.AuthDtos.RegisterRequest;
import com.chalkandtalk.identity.web.AuthDtos.UserResponse;
import com.chalkandtalk.shared.api.ApiException;
import com.chalkandtalk.shared.api.ClientAddresses;
import com.chalkandtalk.shared.api.ErrorCode;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Auth endpoints (API contract section 3). */
@RestController
@RequestMapping("/api/v1/auth")
@Tag(name = "Auth")
class AuthController {

  /** One message for every login failure, so responses do not reveal which emails exist. */
  static final String LOGIN_FAILED = "Email or password is incorrect.";

  private final AccountService accounts;
  private final SessionAuthenticator sessions;
  private final LoginRateLimiter rateLimiter;
  private final CurrentUser currentUser;
  private final ClientAddresses clientAddresses;

  AuthController(
      AccountService accounts,
      SessionAuthenticator sessions,
      LoginRateLimiter rateLimiter,
      CurrentUser currentUser,
      ClientAddresses clientAddresses) {
    this.accounts = accounts;
    this.sessions = sessions;
    this.rateLimiter = rateLimiter;
    this.currentUser = currentUser;
    this.clientAddresses = clientAddresses;
  }

  @GetMapping("/csrf")
  @Operation(summary = "Prime the XSRF-TOKEN cookie", description = "Public.")
  @ApiResponse(responseCode = "204", description = "The XSRF-TOKEN cookie is set")
  ResponseEntity<Void> csrf(@Parameter(hidden = true) CsrfToken token) {
    // Loading the deferred token makes the repository write the XSRF-TOKEN cookie.
    token.getToken();
    return ResponseEntity.noContent().build();
  }

  @PostMapping("/register")
  @Operation(
      summary = "Register and start a session",
      description =
          "Public. 409 if taken. 429 after 50 attempts per hour from one client IP (every attempt"
              + " counts).")
  @ApiResponse(responseCode = "201", description = "Registered and logged in")
  ResponseEntity<UserResponse> register(
      @Valid @RequestBody RegisterRequest body,
      HttpServletRequest request,
      HttpServletResponse response) {
    AppUser user = accounts.register(body.email(), body.password(), body.displayName());
    sessions.logIn(user, request, response);
    return ResponseEntity.status(HttpStatus.CREATED).body(UserResponse.of(user));
  }

  @PostMapping("/login")
  @Operation(
      summary = "Log in and rotate the session",
      description = "Public. 401 with a generic message on any failure; 429 when rate limited.")
  UserResponse login(
      @Valid @RequestBody LoginRequest body,
      HttpServletRequest request,
      HttpServletResponse response) {
    String email = AccountService.normalizeEmail(body.email());
    String clientIp = clientAddresses.resolve(request);
    if (rateLimiter.isBlocked(email, clientIp)) {
      throw new ApiException(
          ErrorCode.RATE_LIMITED, "Too many failed login attempts. Try again later.");
    }
    AppUser user =
        accounts
            .authenticate(email, body.password())
            .orElseThrow(() -> {
              rateLimiter.recordFailure(email, clientIp);
              return new ApiException(ErrorCode.UNAUTHENTICATED, LOGIN_FAILED);
            });
    rateLimiter.recordSuccess(email);
    sessions.logIn(user, request, response);
    return UserResponse.of(user);
  }

  @PostMapping("/logout")
  @Operation(summary = "End the session")
  @ApiResponse(responseCode = "204", description = "The session is invalidated")
  ResponseEntity<Void> logout(HttpServletRequest request, HttpServletResponse response) {
    sessions.logOut(request, response);
    return ResponseEntity.noContent().build();
  }

  @GetMapping("/me")
  @Operation(summary = "The current user", description = "401 when not logged in.")
  UserResponse me(HttpServletRequest request, HttpServletResponse response) {
    return accounts
        .findActive(currentUser.requireId())
        .map(UserResponse::of)
        .orElseThrow(() -> {
          // The account was deleted or disabled after login: end the stale session.
          sessions.logOut(request, response);
          return new ApiException(ErrorCode.UNAUTHENTICATED, "Authentication is required.");
        });
  }
}
