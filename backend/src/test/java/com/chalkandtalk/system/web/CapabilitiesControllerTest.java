package com.chalkandtalk.system.web;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.chalkandtalk.IntegrationTest;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

@IntegrationTest
class CapabilitiesControllerTest {

  @Autowired MockMvc mvc;

  @Test
  void returnsTheContractShapeWithEveryFeatureDisabled() throws Exception {
    mvc.perform(get("/api/v1/system/capabilities"))
        .andExpect(status().isOk())
        .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON))
        .andExpect(header().exists("X-Request-Id"))
        // Strict: no extra or missing members compared with API contract section 2.
        .andExpect(
            content()
                .json(
                    """
                    { "canvasSchemaVersion": 1,
                      "features": { "ai": false, "curriculum": true, "curriculumSearch": true, "pdfImport": false, "revisions": true, "sharing": true },
                      "limits": { "maxDocumentBytes": 5242880, "maxImageBytes": 20971520, "maxPdfBytes": 52428800 } }
                    """,
                    org.springframework.test.json.JsonCompareMode.STRICT));
  }
}
