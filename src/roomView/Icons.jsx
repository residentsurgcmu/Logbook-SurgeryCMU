import React from 'react';
const icons={
 map:'M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2zM9 3v16M15 5v16',
 cube:'M12 2l9 5v10l-9 5-9-5V7l9-5zM3 7l9 5 9-5M12 12v10M7.5 4.5l9 5',
 eye:'M2 12Q12-4 22 12Q12 28 2 12z M15.1 12a3.1 3.1 0 1 1-6.2 0 3.1 3.1 0 1 1 6.2 0',
 lens:'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0M15 15l6 6',
 loc:'M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0M14 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0M12 1v4m0 14v4M1 12h4m14 0h4',
 expand:'M4 9V4h5m6 0h5v5m0 6v5h-5M4 15v5h5',close:'M6 6l12 12M18 6L6 18',check:'M4 12l5 5L20 6',
 back:'M10 5l-7 7 7 7M3 12h18',next:'M9 6l6 6-6 6',down:'M6 9l6 6 6-6',
 chair:'M5 14V6q0-3 3-3h8q3 0 3 3v8M5 14h14a2 2 0 0 1 0 4H5a2 2 0 0 1 0-4M6 18v3m12-3v3',
 clock:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2',
 spin:'M4 5v6h6M4 11a8.2 8.2 0 1 1 2 7',
 tint:'M12 2Q5 10 5 15a7 7 0 0 0 14 0Q19 10 12 2zM9 15q0 3 3 3',
 plus:'M5 12h14M12 5v14',minus:'M5 12h14',
 menu:'M4 7h16M4 12h16M4 17h16',options:'M3 7h10m4 0h4M3 17h4m4 0h10M17 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0M11 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
 pin:'M12 22S4 14 4 10a8 8 0 1 1 16 0c0 4-8 12-8 12zm3-12a3 3 0 1 1-6 0 3 3 0 1 1 6 0'
};
export function Icon({name,size=18}){return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round"><path d={icons[name]}/></svg>}
export function Btn({icon,label,children,className='',...props}){return <button type="button" aria-label={label} title={label} className={className} {...props}>{icon&&<Icon name={icon}/>}{children}</button>}
