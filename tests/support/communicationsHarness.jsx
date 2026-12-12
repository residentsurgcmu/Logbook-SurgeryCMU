import React,{useCallback,useEffect,useState} from "react";
import {createRoot} from "react-dom/client";
import ResidentPlatform,{AdminAssessmentDeletion} from "/src/features/ResidentPlatform.jsx";
import {CaseForm,CaseDetail} from "/src/features/ResidentCases.jsx";
import {RoundAdmin} from "/src/features/RoundAttendance.jsx";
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
function UnsavedCase() {
  const [open,setOpen]=useState(true);
  return <div className="resident-app app-shell-v2 corner-shell" data-workspace-theme="horizon">
    {open ? <CaseForm user={user} people={[]} onClose={()=>setOpen(false)}/> :
      <button onClick={()=>setOpen(true)}>เปิดฟอร์ม</button>}
  </div>;
}
function AdminActions() {
  const [showCase,setShowCase]=useState(false);
  const sample=window.__reviewFixture;
  const workspace={...initial,profiles:sample.people,assessments:[sample.assessment]};
  return <div className="resident-app app-shell-v2 corner-shell" data-workspace-theme="horizon">
    <main>
      <button onClick={()=>setShowCase(true)}>เปิดรายละเอียดเคส</button>
      {showCase && <CaseDetail user={user} row={sample.row} people={[]} onChanged={()=>{}} onClose={()=>setShowCase(false)}/>}
      <AdminAssessmentDeletion workspace={workspace} onRefresh={()=>{}}/>
      <RoundAdmin user={user}/>
    </main>
  </div>;
}
createRoot(document.getElementById("root")).render(location.search==="?unsavedCase" ? <UnsavedCase/> :
  location.search==="?adminActions" ? <AdminActions/> : <Stage/>);
