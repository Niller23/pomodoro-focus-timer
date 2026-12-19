import { createFileRoute } from "@tanstack/react-router";

import CsTimerApp from "@/components/CsTimerApp";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "csTimer – časovač pro Rubikovu kostku (prototyp s vylepšeními)" },
      {
        name: "description",
        content:
          "Časovač pro speedcubing se zamícháním, historií pokusů, průměry podle WCA, sessions a zálohou dat.",
      },
      { property: "og:title", content: "csTimer – časovač pro Rubikovu kostku" },
      {
        property: "og:description",
        content: "Měřte čas skládání, generujte zamíchání a sledujte průměry ao5 a ao12.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Index,
});

function Index() {
  return <CsTimerApp />;
}
