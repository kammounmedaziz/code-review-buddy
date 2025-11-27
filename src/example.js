// src/example.js
function hello(name) {
  console.log("Hello " + name.toUpperCase()); // will throw error if name is null
}
hello(null);
