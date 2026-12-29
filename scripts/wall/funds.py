"""Who is on the wall. FAMOUS: 100 well-known investors (name shown = founder or best-known manager), picked by hand.
BIG: display names and types for the biggest managers; anyone new in the top 100 falls back to the name in the filing.
FAMILY: several filing numbers that belong together (added up). BEFORE: older filing number of the same fund."""
FAMOUS = [l.split('|') for l in '''1067983|Berkshire Hathaway|Greg Abel, after Buffett|value
2026053|Pershing Square|Bill Ackman|activist
1647251|TCI Fund|Chris Hohn|activist
1061768|Baupost Group|Seth Klarman|value
1709323|Himalaya Capital|Li Lu|value
1549575|Dalal Street|Mohnish Pabrai|value
1953324|Aquamarine|Guy Spier|value
1056831|Fairholme|Bruce Berkowitz|value
1112520|Akre Capital|Chuck Akre|value
860643|Gardner Russo & Quinn|Tom Russo|value
1036325|Davis Advisors|Chris Davis|value
1096343|Markel|Tom Gayner|value
915191|Fairfax Financial|Prem Watsa|value
813917|Harris Associates|Bill Nygren|value
807985|Southeastern|Mason Hawkins|value
905567|Yacktman|Don Yacktman|value
1358706|Abrams Capital|David Abrams|value
1553733|Brave Warrior|Glenn Greenberg|value
846222|Greenhaven|Edgar Wachenheim|value
1720792|Ruane Cunniff|Bill Ruane|value
1569205|Fundsmith|Terry Smith|value
1484150|Lindsell Train|Nick Train|value
1641864|Giverny Capital|François Rochon|value
1115373|Semper Augustus|Christopher Bloomstran|value
1697868|Valley Forge Capital|Dev Kantesaria|value
1631014|AltaRock|Mark Massey|value
1759760|H&H International|Duan Yongping|value
1489933|Greenlight (DME)|David Einhorn|value
936753|Ariel Investments|John Rogers|value
1027796|Pzena|Rich Pzena|value
1056823|Horizon Kinetics|Murray Stahl|value
807249|GAMCO|Mario Gabelli|value
898382|Omega (Cooperman)|Leon Cooperman|value
1352662|GMO|Jeremy Grantham|value
1854794|Patient Capital|Samantha McLemore|value
921669|Icahn|Carl Icahn|activist
1791786|Elliott|Paul Singer|activist
1040273|Third Point|Dan Loeb|activist
1517137|Starboard Value|Jeff Smith|activist
1345471|Trian|Nelson Peltz|activist
1418814|ValueAct|Jeff Ubben|activist
1998597|JANA Partners|Barry Rosenstein|activist
1535472|Corvex|Keith Meister|activist
1582090|Sachem Head|Scott Ferguson|activist
850529|Fisher Investments|Ken Fisher|growth
1135730|Coatue|Philippe Laffont|growth
1167483|Tiger Global|Chase Coleman|growth
1103804|Viking Global|Andreas Halvorsen|growth
1061165|Lone Pine|Stephen Mandel|growth
1747057|D1 Capital|Dan Sundheim|growth
1697748|ARK Invest|Cathie Wood|growth
934639|Maverick|Lee Ainslie|growth
1387322|Whale Rock|Alex Sacerdote|growth
1541617|Altimeter|Brad Gerstner|growth
1602189|Dragoneer|Marc Stad|growth
1777813|Atreides|Gavin Baker|growth
2045724|Situational Awareness|Leopold Aschenbrenner|growth
1569049|Light Street|Glen Kacher|growth
1230239|Alkeon|Takis Sparaggis|growth
1517857|Soroban|Eric Mandelblatt|growth
1798849|Durable Capital|Henry Ellenbogen|growth
1088875|Baillie Gifford|Edinburgh, since 1908|growth
1017918|Baron Capital|Ron Baron|growth
1581811|Egerton|John Armitage|growth
1138995|Glenview|Larry Robbins|growth
1762304|HHLR (Hillhouse)|Zhang Lei|growth
1562087|Thiel Macro|Peter Thiel|growth
1065521|SoftBank|Masayoshi Son|growth
1350694|Bridgewater|Ray Dalio|macro
1029160|Soros|George Soros|macro
1536411|Duquesne|Stanley Druckenmiller|macro
1656456|Appaloosa|David Tepper|macro
923093|Tudor|Paul Tudor Jones|macro
1448574|Moore Capital|Louis Bacon|macro
1512857|Brevan Howard|Alan Howard|macro
1389507|Discovery Capital|Rob Citrone|macro
1035674|Paulson & Co.|John Paulson|macro
909661|Farallon|Tom Steyer|macro
1423053|Citadel|Ken Griffin|quant
1273087|Millennium|Izzy Englander|quant
1603466|Point72|Steve Cohen|quant
1218710|Balyasny|Dmitry Balyasny|quant
1037389|Renaissance|Jim Simons|quant
1179392|Two Sigma|John Overdeck & David Siegel|quant
1009207|D. E. Shaw|David Shaw|quant
1167557|AQR|Cliff Asness|quant
1318757|Marshall Wace|Paul Marshall|quant
1510387|Gotham|Joel Greenblatt|quant
1510281|Saba|Boaz Weinstein|quant
1263508|Baker Bros.|Julian & Felix Baker|biotech
1346824|RA Capital|Peter Kolchinsky|biotech
1224962|Perceptive|Joseph Edelman|biotech
1045810|NVIDIA|Jensen Huang|corp
1652044|Alphabet|Sundar Pichai|corp
1018724|Amazon|Andy Jassy|corp
1582202|Swiss National Bank|Switzerland|corp
1767640|Public Investment Fund|Saudi Arabia|corp
1021944|Temasek|Singapore|corp
1166559|Gates Foundation Trust|Bill Gates|corp
1082621|Harvard|University endowment|corp'''.split('\n')]
FAMILY = {2100119: [2100121, 933478, 1811242, 1680208, 1550100, 947529, 1767306, 1984256, 217448, 102909], 1422849: [1422848, 1562230], 80255: [1897612], 1610520: [861177], 1166588: [1520354]}
BEFORE = {2012383: [1364742], 2026053: [1336528], 1489933: [1079114], 1998597: [1159159]}
BIG = {int(l.split('|')[0]): l.split('|')[1:] for l in '''2012383|BlackRock|index
2100119|Vanguard|index
93751|State Street|index
315066|Fidelity (FMR)|manager
1422849|Capital Group|manager
895421|Morgan Stanley|bank
1214717|Geode Capital|index
19617|JPMorgan Chase|bank
70858|Bank of America|bank
914208|Invesco|manager
1610520|UBS|bank
80255|T. Rowe Price|manager
886982|Goldman Sachs|bank
73124|Northern Trust|index
884546|Charles Schwab IM|index
1390777|BNY|bank
1000275|Royal Bank of Canada|bank
72971|Wells Fargo|bank
902219|Wellington|manager
354204|Dimensional|index
820027|Ameriprise|bank
764068|Legal & General|index
38777|Franklin Templeton|manager
1403438|LPL Financial|bank
1407543|Envestnet|manager
748054|American Century|manager
1330387|Amundi|manager
1871926|Nuveen|manager
720005|Raymond James|bank
948046|Deutsche Bank|bank
850529|Fisher Investments|manager
1167557|AQR|quant
1109448|AllianceBernstein|manager
1067983|Berkshire Hathaway|value
312069|Barclays|bank
912938|MFS|manager
815917|Edward Jones|bank
927971|Bank of Montreal|bank
1274173|Janus Henderson|manager
1164508|Arrowstreet|quant
873630|HSBC|bank
831001|Citigroup|bank
713676|PNC|bank
1126328|Principal|pension
1166588|BNP Paribas|bank
1466546|Mitsubishi UFJ AM|manager
1141802|Northwestern Mutual|bank
919079|CalPERS|pension
1582202|Swiss National Bank|corp
200217|Dodge & Cox|manager
1283718|Canada Pension Plan|pension
1423053|Citadel|quant
1540235|Creative Planning|manager
1040188|Victory Capital|manager
1475365|Sumitomo Mitsui Trust|bank
1125816|First Trust|manager
869178|VanEck|manager
53417|Jennison|manager
763212|PRIMECAP|manager
1608046|National Pension Service (Korea)|pension
1009207|D. E. Shaw|quant
1465109|Neuberger Berman|manager
318989|Fidelity International|manager
1086619|Schroders|manager
315032|State Farm|pension
1179392|Two Sigma|quant
1115418|RhumbLine|index
1273087|Millennium|quant
1694217|DZ Bank|bank
1692234|Russell Investments|manager
1218210|Nordea|manager
928047|Manulife|pension
720672|Stifel|bank
946431|Swedbank|bank
1056053|TD Asset Management|manager
1348883|ClearBridge|manager
1666741|Cetera|bank
350894|SEI Investments|manager
1948780|Corient|manager
1386060|Boston Partners|manager
1081019|CalSTRS|pension
1446194|Susquehanna|quant
1535323|Allianz AM|manager
1595888|Jane Street|quant
1088875|Baillie Gifford|manager
1759654|Quantinno|quant
1462245|Hightower|manager
1993888|Pictet|manager
1318757|Marshall Wace|quant
316011|Lilly Endowment|corp
926171|National Bank of Canada|bank
1508097|Sanders Capital|manager
1729829|Qube|quant
1068837|Voya|manager
1373442|Mariner|manager
1546007|Assenagon|manager
1542153|Focus Partners|manager
1018331|Natixis Advisors|manager
36104|U.S. Bancorp|bank
1137774|Prudential Financial|pension
919859|Mackenzie|manager
1652044|Alphabet|corp
1456228|DekaBank|bank
853758|Mercer Advisors|manager
1566475|Cerity Partners|manager
916542|Acadian|quant
92230|Truist|bank'''.split('\n')}
# Trades with exact dates (dated.py): filing numbers of the people or sister companies that report for the same fund. Shown as "reported by ...".
ALSO = {1056831: [1096344, 1214344], 1009207: [1009268], 1535472: [1307631], 807249: [1185533], 1065521: [1755163, 1755143, 1805808], 1166559: [902012],
        1138995: [1228603], 1562087: [1211060], 936753: [938885], 909661: [1040153]}
