import { createFileRoute } from "@tanstack/react-router";

import CsTimerApp from "@/components/CsTimerApp";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "csTimer - Professional Rubik's Cube Speedsolving/Training Timer" },
      {
        name: "description",
        content:
          "Professional Rubik's Cube timer with scrambles, solve history, WCA averages, sessions and export.",
      },
      { property: "og:title", content: "csTimer - Professional Rubik's Cube Timer" },
      {
        property: "og:description",
        content: "Time your solves, generate scrambles and track ao5 and ao12 statistics.",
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
