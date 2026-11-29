B='\033[1m'; D='\033[2m'; G='\033[32m'; Y='\033[33m'; C='\033[36m'; R='\033[31m'; O='\033[0m'
printf "${D}>${O} ${B}Retry failed photo uploads with backoff${O}\n\n"
printf "${C}•${O} Edit ${C}src/upload/retry.ts${O}     ${G}+41${O} ${R}-9${O}\n"
printf "${C}•${O} Edit ${C}src/upload/queue.ts${O}     ${G}+12${O} ${R}-3${O}\n"
printf "${C}•${O} npm test -- upload\n"
i=0
for t in retry.test.ts queue.test.ts backoff.test.ts resume.test.ts limits.test.ts offline.test.ts; do
  i=$((i+15)); printf "  ${G}✓${O} ${D}src/upload/${O}$t\n"; printf '\033]9;4;1;%d\007' $i; sleep 1.2
done
while :; do printf '\033]9;4;1;92\007'; printf "  ${D}watching for changes${O}\r"; sleep 2; done
