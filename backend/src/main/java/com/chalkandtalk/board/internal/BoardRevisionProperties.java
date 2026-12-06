package com.chalkandtalk.board.internal;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;
import org.springframework.validation.annotation.Validated;

/**
 * Document revision snapshots ({@code chalkandtalk.boards.revisions.*}; database design 3.2: at
 * most one snapshot every 5 minutes per board, the newest 50 kept).
 *
 * @param snapshotInterval the minimum time between two snapshots taken by saves of one board
 * @param retain how many snapshots per board the retention job keeps
 */
@ConfigurationProperties(prefix = "chalkandtalk.boards.revisions")
@Validated
public record BoardRevisionProperties(
    @DefaultValue("5m") @NotNull Duration snapshotInterval,
    @DefaultValue("50") @Min(1) int retain) {}
