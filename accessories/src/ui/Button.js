export default function Button({ label, onClick, dataset = "", type, icon = "" }) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = `btn ${type || "primary"}`;
  if (icon) {
    const i = document.createElement("i");
    i.className = icon;
    btn.append(i);
  }
  btn.append(document.createTextNode(label));
  btn.onclick = (e) => onClick?.(e);
  btn.dataset.index = dataset;
  return btn;
}
