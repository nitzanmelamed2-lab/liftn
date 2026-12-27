// רק מה שהדמות צריכה מ-Three.js. בנייה, בתיקייה זמנית עם three@0.188.0 ו-esbuild:
// npx esbuild three-entry.js --bundle --minify --format=esm --legal-comments=none --outfile=app/vendor/three.js
export {
  CanvasTexture, Color, DirectionalLight, DoubleSide, Group, Matrix3, Matrix4, Mesh, MeshBasicMaterial, MeshPhysicalMaterial,
  NeutralToneMapping, NoColorSpace, PCFShadowMap, PMREMGenerator, PerspectiveCamera, PlaneGeometry, Quaternion, RepeatWrapping,
  SRGBColorSpace, Scene, ShaderChunk, Skeleton, Texture, Vector3, WebGLRenderer,
} from "three";
export { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
export { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
export { clone as cloneSkinned } from "three/addons/utils/SkeletonUtils.js";
