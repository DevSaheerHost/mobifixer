import Button from "../ui/Button.js";

export default function Card({ title, content, button, classN, icon }) {
  const div = document.createElement("div");
  div.className = "card";
  if (classN) div.classList.add(...String(classN).split(/\s+/).filter(Boolean));

  if (icon) {
    const iconWrap = document.createElement("div");
    iconWrap.className = "icon";
    const i = document.createElement("i");
    i.className = icon;
    iconWrap.append(i);
    div.append(iconWrap);
  }

  const h3 = document.createElement("h3");
  h3.textContent = title;

  const body = document.createElement("div");
  body.className = "card-content";
  body.innerHTML = content || "";

  div.append(h3, body);

  if (button) {
    div.append(Button(button));
  }

  return div;
}
