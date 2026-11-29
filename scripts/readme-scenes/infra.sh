B='\033[1m'; D='\033[2m'; G='\033[32m'; Y='\033[33m'; C='\033[36m'; R='\033[31m'; O='\033[0m'
printf "${D}>${O} ${B}Move the image builder to Node 22${O}\n\n"
printf "${G}●${O} Edit ${C}infra/builder/Dockerfile${O}    ${G}+3${O} ${R}-3${O}\n"
printf "${G}●${O} terraform plan\n  ${D}└${O} 3 to change, 0 to add, 0 to destroy\n"
printf "${G}●${O} docker build fernhill-builder:node22\n"
n=0
for s in "FROM node:22-slim" "WORKDIR /srv" "COPY package*.json ./" "RUN npm ci" "COPY . ." "RUN npm run build" "RUN npm prune --omit=dev"; do
  n=$((n+1)); printf "  ${D}step %d/11${O}  %s\n" $n "$s"; printf '\033]9;4;1;%d\007' $((n*8)); sleep 1.5
done
while :; do printf '\033]9;4;1;64\007'; sleep 2; done
