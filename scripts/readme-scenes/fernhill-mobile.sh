B='\033[1m'; D='\033[2m'; G='\033[32m'; Y='\033[33m'; C='\033[36m'; R='\033[31m'; O='\033[0m'
printf "${D}>${O} ${B}Fix the onboarding crash on iOS 18${O}\n\n"
sleep 0.3
printf "${C}•${O} Reproduced it in the simulator\n"
printf "${C}•${O} A missing flag in ${C}onboarding_flags${O} is the cause\n"
printf "${C}•${O} Wrote migration ${C}0042_onboarding_flags${O}\n  ${D}2 tables, 1 index${O}\n"
printf "${C}•${O} npm test  ${G}58 passed${O}\n\n"
sleep 0.5
printf "${Y}?${O} ${B}Run migration 0042 on staging now?${O}\n  ${D}y yes   n no   e edit the plan${O}\n"
printf '\033]777;notify;Codex;Run migration 0042 on staging now?\033\\'
exec sleep 3600
