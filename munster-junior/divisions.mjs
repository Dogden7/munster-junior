export const DIVISIONS={
 '1':{name:'Junior League Division 1',label:'Junior Division 1',source:'https://munsterrugby.sportlomo.com/league/216469/',snapshot:'snapshot.json'},
 'south-junior-2':{name:'South - Junior 2 League',label:'South - Junior 2 League',source:'https://munsterrugby.sportlomo.com/league/219030/',snapshot:'snapshot-south-junior-2.json'},
 "junior-2":{name:"Junior League Division 2",label:"Junior Division 2",source:'https://munsterrugby.sportlomo.com/league/216454/',snapshot:'snapshot-junior-2.json'},
 "junior-3":{name:"Junior League Division 3",label:"Junior Division 3",source:'https://munsterrugby.sportlomo.com/league/216455/',snapshot:'snapshot-junior-3.json'},
 "women-1":{name:"Womens Division 1",label:"Women's Division 1",source:'https://munsterrugby.sportlomo.com/league/218357/',snapshot:'snapshot-women-1.json'},
 "women-2a":{name:"Womens Division 2A",label:"Women's Division 2A",source:'https://munsterrugby.sportlomo.com/league/218359/',snapshot:'snapshot-women-2a.json'},
 "women-2b":{name:"Womens Division 2B",label:"Women's Division 2B",source:'https://munsterrugby.sportlomo.com/league/218360/',snapshot:'snapshot-women-2b.json'},
 "senior-clubs-1":{name:"Munster Senior Clubs League Division 1",label:"Senior Clubs Division 1",source:'https://munsterrugby.sportlomo.com/league/218722/',snapshot:'snapshot-senior-clubs-1.json'},
 "senior-clubs-2":{name:"Munster Senior Clubs League Division 2",label:"Senior Clubs Division 2",source:'https://munsterrugby.sportlomo.com/league/218723/',snapshot:'snapshot-senior-clubs-2.json'},
 "north-1":{name:"North Munster Gleeson League Division 1",label:"North Gleeson Division 1",source:'https://munsterrugby.sportlomo.com/league/217416/',snapshot:'snapshot-north-1.json'},
 "north-2":{name:"North Munster Gleeson League Division 2",label:"North Gleeson Division 2",source:'https://munsterrugby.sportlomo.com/league/217417/',snapshot:'snapshot-north-2.json'},
 "south-junior-3":{name:"South - Junior 3 League",label:"South Junior 3",source:'https://munsterrugby.sportlomo.com/league/219174/',snapshot:'snapshot-south-junior-3.json'}
};
export function getDivision(id='1'){
 if(!Object.hasOwn(DIVISIONS,id))throw new Error('Unknown division');
 return DIVISIONS[id];
}
