import { createRoot } from "react-dom/client";
import { GameScreen } from "./ui/GameScreen";
import "./ui/style.css";

createRoot(document.getElementById("root")!).render(<GameScreen />);
