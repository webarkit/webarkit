# The figure check, seen to catch two figures altered on purpose in a copy of the report: a decimal of the prose
# and a count of the rule's own table. usage: bash check-figures-negative.sh  ->  out/check-figures-negative.txt
cd D:/kalwalt-github/webarkit/_reports/2026-12-25-two-starts
T=out/due-partenze.altered.md
sed -e 's/sale di 8,09 punti su `pinball-bench`/sale di 8,19 punti su `pinball-bench`/' -e 's/| \*\*Z\*\* | D15 | no (0 video su 6) | no (3 coppie) |/| **Z** | D15 | no (0 video su 6) | no (2 coppie) |/' due-partenze.md > $T
{
  echo "altered on purpose: 8,09 -> 8,19 (section 1, Z's gain on D25); 3 coppie -> 2 coppie (table 6.1, Z on D15)"
  echo "lines changed: $(diff due-partenze.md $T | grep -c '^>')"
  node check-figures.mjs $T
  echo "exit $?"
} > out/check-figures-negative.txt 2>&1
rm -f $T
cat out/check-figures-negative.txt
