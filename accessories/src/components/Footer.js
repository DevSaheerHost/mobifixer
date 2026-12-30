export default function Footer() {
  const footer = document.createElement("footer");
  footer.className = "app-footer";
  footer.innerHTML = `
    <div class="footer-inner">
      <span class="footer-brand">
        <i class="fa-solid fa-boxes-stacked"></i>
        MobiFixer Accessories
      </span>
      <span class="footer-meta">
        <span>© ${new Date().getFullYear()} MobiFixer</span>
        <a href="../CHANGELOG.md">Changelog</a>
        <span>v4.8.7</span>
      </span>
    </div>
  `;
  return footer;
}
