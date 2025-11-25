import dotenv from "dotenv";
dotenv.config();
import { reviewDiffWithAI } from "./src/reviewer.js";

const dummyDiff = `
diff --git a/src/test.js b/src/test.js
new file mode 100644
index 0000000..1234567
--- /dev/null
+++ b/src/test.js
@@ -0,0 +1,5 @@
+function hello(name) {
+  console.log("Hello " + name)
+}
+hello(null);
`;

async function test() {
  const review = await reviewDiffWithAI(dummyDiff);
  console.log(review);
}

test();
