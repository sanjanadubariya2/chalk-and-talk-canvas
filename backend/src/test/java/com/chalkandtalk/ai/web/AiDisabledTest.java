package com.chalkandtalk.ai.web;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.chalkandtalk.IntegrationTest;
import com.chalkandtalk.TestUsers;
import com.chalkandtalk.TestUsers.Session;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;

/**
 * With no provider configured (the default everywhere outside the AI tests), the assistant is off:
 * capabilities say so, gated endpoints are {@code 503}, and listing and deleting still work (AI
 * contract section 2.2).
 */
@IntegrationTest
class AiDisabledTest {

  private static final String AI = "/api/v1/ai/conversations";

  @Autowired MockMvc mvc;
  @Autowired JdbcClient jdbc;

  Session alice;

  @BeforeEach
  void users() throws Exception {
    alice = TestUsers.register(mvc);
  }

  @Test
  void capabilitiesReportAiDisabled() throws Exception {
    mvc.perform(get("/api/v1/system/capabilities"))
        .andExpect(jsonPath("$.features.ai").value(false));
  }

  @Test
  void gatedEndpointsReturn503BeforeAnyOtherCheck() throws Exception {
    String id = UUID.randomUUID().toString();
    mvc.perform(
            alice
                .apply(post(AI))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"boardId\":\"" + UUID.randomUUID() + "\"}"))
        .andExpect(status().isServiceUnavailable())
        .andExpect(jsonPath("$.code").value("FEATURE_DISABLED"))
        .andExpect(jsonPath("$.detail").value("The AI assistant is not configured on this server"))
        .andExpect(jsonPath("$.requestId").isString());
    // The gate comes before the media type check (section 2.3).
    mvc.perform(
            alice
                .apply(post(AI + "/" + id + "/messages"))
                .contentType(MediaType.TEXT_PLAIN)
                .content("hello"))
        .andExpect(status().isServiceUnavailable());
    mvc.perform(alice.apply(get(AI + "/" + id))).andExpect(status().isServiceUnavailable());
  }

  @Test
  void authenticationComesBeforeTheGate() throws Exception {
    mvc.perform(get(AI + "/" + UUID.randomUUID())).andExpect(status().isUnauthorized());
  }

  @Test
  void listingAndDeletingStillWork() throws Exception {
    UUID conversation = UUID.randomUUID();
    jdbc.sql("INSERT INTO ai_conversation (id, owner_id, title) VALUES (:id, :owner, 'Kept')")
        .param("id", conversation)
        .param("owner", alice.userId())
        .update();
    jdbc.sql(
            "INSERT INTO ai_message (id, conversation_id, role, status, content)"
                + " VALUES (:id, :c, 'USER', 'COMPLETE', '[{\"type\":\"text\",\"text\":\"secret\"}]'::jsonb)")
        .param("id", UUID.randomUUID())
        .param("c", conversation)
        .update();

    mvc.perform(alice.apply(get(AI)))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.items[0].id").value(conversation.toString()))
        .andExpect(jsonPath("$.items[0].messageCount").value(1))
        .andExpect(jsonPath("$.items[0].messages").doesNotExist());
    mvc.perform(alice.apply(delete(AI + "/" + conversation))).andExpect(status().isNoContent());
    mvc.perform(alice.apply(delete(AI + "/" + conversation))).andExpect(status().isNotFound());
  }
}
