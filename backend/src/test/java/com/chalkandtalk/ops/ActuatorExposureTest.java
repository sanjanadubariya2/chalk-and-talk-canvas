package com.chalkandtalk.ops;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.chalkandtalk.IntegrationTest;
import com.chalkandtalk.TestUsers;
import com.chalkandtalk.TestUsers.Session;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.web.servlet.MockMvc;

/**
 * The default deployment (no {@code MANAGEMENT_PORT}): only {@code health} and {@code info} are
 * exposed, and there is no metrics endpoint, not even for a signed-in user. Anonymous access is
 * covered by {@code SecurityBaselineTest}.
 */
@IntegrationTest
class ActuatorExposureTest {

  @Autowired MockMvc mvc;

  @Test
  void signedInUsersCannotReachAnyOtherActuatorEndpoint() throws Exception {
    Session user = TestUsers.register(mvc);
    for (String path : ManagementPortTest.FORBIDDEN) {
      if (path.equals("/actuator/info")) {
        continue;
      }
      mvc.perform(get(path).cookie(user.sessionCookie())).andExpect(status().isNotFound());
    }
    mvc.perform(get("/actuator/prometheus").cookie(user.sessionCookie()))
        .andExpect(status().isNotFound());
  }
}
