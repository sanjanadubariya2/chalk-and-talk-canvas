package com.chalkandtalk.board.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.chalkandtalk.IntegrationTest;
import com.chalkandtalk.TestUsers;
import com.chalkandtalk.TestUsers.Session;
import com.chalkandtalk.board.api.BoardDocumentQuery;
import com.chalkandtalk.board.api.BoardDocumentQuery.CurrentDocument;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.web.servlet.MockMvc;

@IntegrationTest
class BoardDocumentQueryTest {

  @Autowired MockMvc mvc;
  @Autowired BoardDocumentQuery query;

  @Test
  void ownerGetsTheCurrentDocumentAndRevision() throws Exception {
    Session alice = TestUsers.register(mvc);
    UUID boardId = UUID.fromString(BoardControllerTest.createBoard(mvc, alice, "Query board"));

    CurrentDocument current = query.findCurrent(boardId, alice.userId()).orElseThrow();

    assertThat(current.revision()).isEqualTo(1);
    assertThat(current.content().get("boardId").asString()).isEqualTo(boardId.toString());
    assertThat(current.content().get("pageOrder").size()).isEqualTo(1);
  }

  @Test
  void otherOwnersUnknownAndDeletedBoardsAreAbsent() throws Exception {
    Session alice = TestUsers.register(mvc);
    Session bob = TestUsers.register(mvc);
    UUID boardId = UUID.fromString(BoardControllerTest.createBoard(mvc, alice, "Private"));

    assertThat(query.findCurrent(boardId, bob.userId())).isEmpty();
    assertThat(query.findCurrent(UUID.randomUUID(), alice.userId())).isEmpty();

    mvc.perform(alice.apply(delete("/api/v1/boards/" + boardId))).andExpect(status().isNoContent());
    assertThat(query.findCurrent(boardId, alice.userId())).isEmpty();
  }
}
