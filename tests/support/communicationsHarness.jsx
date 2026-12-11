import React,{useCallback,useEffect,useState} from "react";
import {createRoot} from "react-dom/client";
import ResidentPlatform from "/src/features/ResidentPlatform.jsx";
import "/src/tokens.css";
import "/src/styles.css";
import "/src/resident.css";
import "/src/residentCorner.css";
import "/src/mobile-assessment.css";
import "/src/mySpace.css";
import "/src/workspaceThemes.css";

const user=window.__fixtureUser;
const initial={user,profiles:[],requests:[],assessments:[],notifications:[],templates:[],assignments:[],examRecords:[],staffDirectory:[],registeredStaff:[]};
function Stage() {
  const [workspace,setWorkspace]=useState(null);
  const reload=useCallback(async()=>{
    const [notifications,fixture]=await Promise.all(
      ["/fixture/inbox","/fixture/assessment"].map(url=>fetch(url).then(response=>response.json()))
    );
    setWorkspace({...initial,...fixture,notifications});
  },[]);
  useEffect(()=>{void reload();},[reload]);
  return workspace && <ResidentPlatform workspace={workspace} theme="horizon" onRefresh={reload}/>;
}
createRoot(document.getElementById("root")).render(<Stage/>);
