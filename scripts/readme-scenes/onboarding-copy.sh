B='\033[1m'; D='\033[2m'; G='\033[32m'; C='\033[36m'; R='\033[31m'; O='\033[0m'
printf "${D}>${O} ${B}Tighten the onboarding copy to one line per screen${O}\n\n"
printf "${G}●${O} Edit ${C}app/onboarding/strings.json${O}  ${G}+9${O} ${R}-21${O}\n"
printf "${G}●${O} npm run lint:copy  ${G}clean${O}\n\n"
printf "${D}Done. 1 file changed.${O}\n"
exec sleep 3600
