B='\033[1m'; D='\033[2m'; G='\033[32m'; Y='\033[33m'; C='\033[36m'; R='\033[31m'; O='\033[0m'
printf "${D}>${O} ${B}Search should match ingredients, not only titles${O}\n\n"
sleep 0.3
printf "${G}●${O} Search \"ingredient\" in ${C}src/search${O}   ${D}18 matches${O}\n"
printf "${G}●${O} Edit ${C}src/search/index.ts${O}         ${G}+41${O} ${R}-9${O}\n"
printf "${G}●${O} Rebuilt the local index           ${D}2.1 s${O}\n"
printf "${G}●${O} npm run e2e -- search\n  ${D}└${O} ${G}12 passed${O}\n\n"
sleep 0.5
printf "${Y}?${O} ${B}Rebuild the production search index tonight?${O}\n  ${D}1 Yes   2 No, tell me why${O}\n"
printf '\033]9;Rebuild the production search index tonight?\007'
exec sleep 3600
