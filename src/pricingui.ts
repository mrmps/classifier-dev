import { PRICING } from "./pages";
import { pricingPage } from "./site/pages";

export function pricingHtml(signedIn = false) {
  return pricingPage(PRICING, signedIn);
}
