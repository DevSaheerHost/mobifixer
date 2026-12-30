// utils/router.js
import Home from "../pages/Home.js";
import About from "../pages/About.js";
import Product from "../pages/Product.js";
import AddProduct from "../pages/AddProduct.js";

export default async function router() {
  const route = location.hash.replace(/^#\/?/, "").split("?")[0].toLowerCase() || "home";
  const main = document.createElement("main");
  main.className = "app-main";

  switch (route) {
    case "about": {
      main.append(await About());
      break;
    }
    case "product":
    case "products": {
      main.append(await Product());
      break;
    }
    case "add-product": {
      main.append(AddProduct());
      break;
    }
    default: {
      main.append(await Home());
      break;
    }
  }

  window.scrollTo({ top: 0, behavior: "instant" });
  return main;
}
