package com.chalkandtalk;

import org.springframework.security.test.web.support.WebTestUtils;
import org.springframework.security.web.csrf.CsrfTokenRepository;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

/** Test support for exercising the real CSRF cookie and header flow through MockMvc. */
public final class CsrfTestSupport {

  private CsrfTestSupport() {}

  /**
   * Reinstalls the application's real CSRF repository. Spring Security Test's {@code csrf()}
   * post-processor permanently wraps the shared {@code CsrfFilter}'s repository in a test double,
   * so tests that exercise the real {@code XSRF-TOKEN} cookie / {@code X-XSRF-TOKEN} header flow
   * apply this to every request.
   */
  public static RequestPostProcessor realCsrf(CsrfTokenRepository repository) {
    return request -> {
      WebTestUtils.setCsrfTokenRepository(request, repository);
      return request;
    };
  }
}
