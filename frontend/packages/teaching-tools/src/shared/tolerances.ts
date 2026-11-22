/**
 * Every numerical tolerance used by @cat/teaching-tools, in one place.
 * Rationale and guarantees: docs/modules/teaching-tools/numerical-precision.md.
 *
 * All values assume IEEE-754 double precision (Number.EPSILON ≈ 2.22e-16) and
 * world coordinates of magnitude ≤ 1e6 (canvas-document-schema rounds to 2 dp).
 */

// ---------------------------------------------------------------- calculator

/**
 * Radian-mode trig snapping. An argument within this many ulps-of-|x| of a
 * multiple of the double `Math.PI / 2` is treated as that exact multiple:
 * sin/cos return exact 0 or ±1, and tan returns 0 or a domain error (asymptote).
 * `pi/2`, `3pi/2`, `3*pi/2` and `-5pi/2` land at distance 0 (measured), so 4 ulps
 * covers the rounding of one or two further operations without catching
 * deliberately nearby inputs such as `pi/2 - 1E-14`.
 */
export const TRIG_SNAP_ULPS = 4;

/** Snapping is applied only for |x| ≤ this. Beyond it the ulp tolerance grows too coarse to be meaningful. */
export const TRIG_SNAP_MAX_ARGUMENT = 1e6;

// ---------------------------------------------------------------- geometry

/** Relative test for "parallel": |cross(u, v)| < this × |u| × |v| (sine of the angle between them). */
export const PARALLEL_SINE_TOLERANCE = 1e-12;

/** Parametric slack when deciding whether an intersection lies on a segment's endpoint. */
export const SEGMENT_PARAMETER_TOLERANCE = 1e-12;

/** World-unit slack when deciding whether circles (or a line and circle) touch or intersect. */
export const CONTACT_TOLERANCE = 1e-9;

/** Relative squared-length test (h² ≤ this × max(1, r²)) under which two intersection points merge into a tangent point. */
export const TANGENT_RELATIVE_TOLERANCE = 1e-9;

/** Area (world units²) below which a triangle is treated as degenerate (collinear). */
export const DEGENERATE_AREA = 1e-12;

/** Length below which a direction vector is treated as zero (for example, opposite unit vectors summed). */
export const ZERO_LENGTH = 1e-12;

/** Angular slack (radians) for "full circle" checks. */
export const ANGLE_TOLERANCE_RAD = 1e-9;

/** Angular slack (degrees) at the ends of a 180° protractor's arc. */
export const ANGLE_TOLERANCE_DEG = 1e-9;

/** Slack added before floor/ceil when counting how many steps fit, so 0.9 / 0.3 counts as 3, not 2. */
export const COUNT_SLACK = 1e-9;

/** Accuracy the geometry module is tested to (A4-T1 acceptance criterion). */
export const GEOMETRY_TEST_TOLERANCE = 1e-6;
