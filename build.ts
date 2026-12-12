import {
  copyFileSync,
  mkdirSync,
  readFileSync as read,
  writeFileSync,
} from "node:fs";
const script: string = read("dist/game.js", "utf8").replace(
  "base64,IMAGE",
  "base64," + read("map.jpg").toString("base64"),
);
writeFileSync(
  "Orders.html",
  read("index.html", "utf8") + "<script>" + script + "</script>",
);
mkdirSync("dist/site", { recursive: true });
copyFileSync("Orders.html", "dist/site/index.html");
