import {
  copyFileSync,
  mkdirSync,
  readFileSync as read,
  writeFileSync,
} from "node:fs";
const simulation = read("dist/simulation.js", "utf8").replace(/^export /gm, "");
const script: string = read("dist/game.js", "utf8")
  .replace(
    /^import (.*) from "\.\/simulation\.js";/m,
    (_, bindings) => `const ${bindings} = (()=>{
${simulation}
return ${bindings};
})();`,
  )
  .replace("base64,IMAGE", "base64," + read("map.jpg").toString("base64"));
writeFileSync(
  "Orders.html",
  read("index.html", "utf8") + "<script>" + script + "</script>",
);
mkdirSync("dist/site", { recursive: true });
copyFileSync("Orders.html", "dist/site/index.html");
