import React from "react";
import {createRoot} from "react-dom/client";
import Conference from "/src/features/ResidentConference.jsx";
import Display from "/src/features/FridayDiscussionSession.jsx";
import "/src/styles.css";
import "/src/resident.css";
import "/src/tokens.css";

const params = new URLSearchParams(location.search);
const user = window.__fridayActor;
const id = params.get("fridayRoom");
createRoot(document.getElementById("root")).render(
  id ? <Display day={params.get("fridayDate")} start={{kind:"audience",id}} user={user}/> : <Conference user={user}/>
);
