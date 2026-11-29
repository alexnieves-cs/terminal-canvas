B='\033[1m'; D='\033[2m'; G='\033[32m'; Y='\033[33m'; C='\033[36m'; R='\033[31m'; O='\033[0m'
printf "${D}>${O} ${B}Add a CSV export for recipes, one row per recipe${O}\n\n"
sleep 0.3
printf "${G}●${O} Read ${C}src/export/rows.ts${O}            ${D}88 lines${O}\n"
printf "${G}●${O} Read ${C}src/export/csv.ts${O}            ${D}142 lines${O}\n"
printf "${G}●${O} Edit ${C}src/export/csv.ts${O}          ${G}+24${O} ${R}-6${O}\n"
printf "${G}●${O} npm test -- export\n  ${D}└${O} ${G}31 passed${O} ${D}in 2 files${O}\n\n"
sleep 0.5
printf "${Y}?${O} ${B}Allow edits to src/export/index.ts?${O}\n  ${D}1 Yes   2 Yes, this session   3 No${O}\n"
printf '\033]9;Allow edits to src/export/index.ts?\007'
exec sleep 3600
