package com.chalkandtalk.asset.internal;

/** A file type recognised from its leading bytes. */
record DetectedType(AssetKind kind, String mimeType) {

  static final DetectedType PNG = new DetectedType(AssetKind.IMAGE, "image/png");
  static final DetectedType JPEG = new DetectedType(AssetKind.IMAGE, "image/jpeg");
  static final DetectedType GIF = new DetectedType(AssetKind.IMAGE, "image/gif");
  static final DetectedType WEBP = new DetectedType(AssetKind.IMAGE, "image/webp");
  static final DetectedType PDF = new DetectedType(AssetKind.PDF, "application/pdf");
  static final DetectedType GLB = new DetectedType(AssetKind.MODEL_3D, "model/gltf-binary");
}
