D='\033[2m'; G='\033[32m'; B='\033[1m'; O='\033[0m'
while :; do
  printf "\033[2J\033[H ${B}RERUN${O} ${D}src/export/csv.ts${O}\n\n"
  printf " ${G}✓${O} src/export/csv.test.ts ${D}(12 tests)${O}  41ms\n"
  printf " ${G}✓${O} src/export/rows.test.ts ${D}(19 tests)${O}  27ms\n"
  printf " ${G}✓${O} src/recipes/units.test.ts ${D}(8 tests)${O}  9ms\n\n"
  printf " ${D}Test Files${O}  ${G}3 passed${O} (3)\n ${D}     Tests${O}  ${G}39 passed${O} (39)\n\n ${D}Waiting for file changes...${O}\n"
  sleep 1.5
done
