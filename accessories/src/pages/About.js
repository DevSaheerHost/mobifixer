import showToast from "../ui/toast.js";

export default function About() {
  const section = document.createElement("section");
  section.className = "page about-page";

  section.innerHTML = `
    <div class="about-hero">
      <div class="about-copy">
        <span class="eyebrow"><i class="fa-solid fa-circle-info"></i>About</span>
        <h2>Built for MobiFixer</h2>
        <p>We specialize in mobile repair, service tracking, and smart inventory management — helping your shop stay organized, accurate and ready for every customer.</p>
      </div>
      <button type="button" class="btn primary contact-btn">
        <i class="fa-solid fa-phone"></i>
        Contact Us
      </button>
    </div>

    <div class="about-grid">
      <div class="info-card">
        <div class="icon"><i class="fa-solid fa-eye"></i></div>
        <h3>Our Vision</h3>
        <p>To redefine the mobile service experience with technology and transparency.</p>
      </div>
      <div class="info-card">
        <div class="icon"><i class="fa-solid fa-screwdriver-wrench"></i></div>
        <h3>Our Services</h3>
        <p>We handle all types of mobile board-level repairs with precision and care.</p>
      </div>
      <div class="info-card">
        <div class="icon"><i class="fa-solid fa-award"></i></div>
        <h3>Experience</h3>
        <p>Over 5 years in mobile service and tech solutions you can rely on.</p>
      </div>
    </div>
  `;

  section.querySelector(".contact-btn").addEventListener("click", () => {
    showToast("📞 Call us at +91 75929 49476!", "success");
  });

  return section;
}
