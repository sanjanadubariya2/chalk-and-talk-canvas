package com.chalkandtalk.asset.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.chalkandtalk.IntegrationTest;
import com.chalkandtalk.TestUsers;
import com.chalkandtalk.TestUsers.Session;
import com.chalkandtalk.asset.AssetFixtures;
import com.chalkandtalk.asset.SiloContainer;
import com.chalkandtalk.asset.internal.storage.ObjectStorage;
import com.chalkandtalk.asset.internal.storage.S3ObjectStorage;
import com.jayway.jsonpath.JsonPath;
import java.util.Arrays;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

/**
 * The whole asset flow with {@code chalkandtalk.assets.storage.type=s3} against PGSTY Silo, the
 * local stand-in for production S3 (ADR-007).
 */
@IntegrationTest
@Testcontainers
class AssetS3StorageTest {

  @Container static final SiloContainer SILO = new SiloContainer();

  @DynamicPropertySource
  static void s3(DynamicPropertyRegistry registry) {
    registry.add("chalkandtalk.assets.storage.type", () -> "s3");
    registry.add("chalkandtalk.assets.storage.s3.endpoint", SILO::endpoint);
    registry.add("chalkandtalk.assets.storage.s3.bucket", () -> "assets-app-test");
    registry.add("chalkandtalk.assets.storage.s3.path-style-access", () -> "true");
    registry.add("chalkandtalk.assets.storage.s3.access-key-id", SILO::accessKey);
    registry.add("chalkandtalk.assets.storage.s3.secret-access-key", SILO::secretKey);
    registry.add("chalkandtalk.assets.storage.s3.create-bucket-if-missing", () -> "true");
  }

  @Autowired MockMvc mvc;
  @Autowired ObjectStorage storage;

  @Test
  void uploadsStreamsAndDeletesThroughS3() throws Exception {
    assertThat(storage).isInstanceOf(S3ObjectStorage.class);
    Session alice = TestUsers.register(mvc);
    byte[] pdf = AssetFixtures.pdf(2);

    String body =
        mvc.perform(
                multipart("/api/v1/assets")
                    .file(new MockMultipartFile("file", "s3.pdf", "application/pdf", pdf))
                    .cookie(alice.sessionCookie())
                    .with(csrf().asHeader()))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.pageCount").value(2))
            .andReturn()
            .getResponse()
            .getContentAsString();
    String id = JsonPath.read(body, "$.id");
    String key = "assets/" + id;
    assertThat(storage.exists(key)).isTrue();

    mvc.perform(alice.apply(get("/api/v1/assets/" + id + "/content")))
        .andExpect(status().isOk())
        .andExpect(content().bytes(pdf));
    mvc.perform(alice.apply(get("/api/v1/assets/" + id + "/content")).header("Range", "bytes=5-14"))
        .andExpect(status().isPartialContent())
        .andExpect(header().string("Content-Range", "bytes 5-14/" + pdf.length))
        .andExpect(content().bytes(Arrays.copyOfRange(pdf, 5, 15)));

    mvc.perform(alice.apply(delete("/api/v1/assets/" + id))).andExpect(status().isNoContent());
    assertThat(storage.exists(key)).isFalse();
  }
}
