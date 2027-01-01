/* Norfolk FWD directory lists. One source for sign-up, matching and the profile.
   Edit a list here and every page picks it up. */
(function(){
const DO=[
 ['Strategy and money',['Business planning and strategy','Project management','Finance and accounting','Grant writing','Nonprofit fundraising']],
 ['Marketing and communications',['Branding','Marketing','Communications and PR','Journalism and media relations','Crisis communications','Writing and storytelling','Social media']],
 ['Design, web and tech',['Graphic design','Photography and video','Web and digital','Software and data']],
 ['Events and community',['Event planning and production','Community engagement','Networking and relationships','Volunteer coordination','Youth programs']],
 ['People and operations',['Operations','Hiring and HR','Coaching and leadership','Wellness and avoiding burnout','Mediation']],
 ['Law and policy',['Law','Government and policy']],
 ['Building and space',['Architecture','Real estate','Construction and trades']]
];
const WHERE=[['Industries',['Advertising and marketing','Journalism and media','Arts and culture','Food and drink','Music and entertainment','Hospitality and tourism','Retail','Manufacturing','Real estate and development','Nonprofits and civic','Tech and startups','Healthcare','Early childhood and K–12','Higher education','Government','Military and defense']]];
const CARE=[
 ['Things to do',['Live music','Nightlife','Food and drink','Markets and festivals','Sports and play','Fashion']],
 ['How it looks',['Public art and galleries','Parks and green space','The waterfront','Historic places']],
 ['Who it welcomes',['Neighborhoods','Belonging and access','Volunteering and service']],
 ['Learning',['Youth and learning']],
 ['How it works',['Small business','Housing','Transit and biking','Environment','Health']]
];
const MAZE=[
 ['Plan it',['Market research','Business plan','Startup costs','Creating a budget','Pricing your work','Negotiating your rates']],
 ['Fund it',['Grants','Sponsors','Investors','Business credit']],
 ['Make it legal',['Choosing a structure','Registering a name','Norfolk business license','Taxes and IDs','Contracts','SWaM certification']],
 ['Open a space',['Finding a location','Zoning approval','Civic league support','Health department','Building permits']],
 ['Put on an event',['Special event permit','ABC banquet license','Vendor license','Event insurance','Recruiting volunteers']],
 ['Get seen',['Pitch deck','Branding and naming','Building a website','Getting press','Social media']],
 ['Grow it',['Product launch','Getting into stores','Distribution','Hiring a first team','Scaling up']]
];
const SHOW=[['How you\'ll show up',['Coffee','A call','An intro to someone I know','Review or edit their work','Come to a meeting with them','Invite them to a meeting or event','Help on a project (a few weeks)','Write a letter of support','Promote it to my followers','Share space (kitchen, shop, meeting room)','Lend gear','A small group or circle']]];
const BEEN=['A woman running a business','A first-generation founder','A veteran or military spouse','A parent building something','A career changer','A minority-owned business','An LGBTQ+ owned business','An immigrant or international founder','Neurodivergent or disabled','Started from scratch'];
const NEEDS=[
 ["I have an idea but don't know where to start",['Business plan','Market research']],
 ['I need to know if it can make money',['Startup costs','Creating a budget','Pricing your work']],
 ['I need a physical space',['Finding a location','Zoning approval','Building permits']],
 ['I need help navigating the City',['Norfolk business license','Zoning approval','Special event permit','Civic league support']],
 ['I need funding or sponsors',['Grants','Sponsors','Investors','Pitch deck']],
 ['I need to build an audience',['Social media','Getting press','Branding and naming']],
 ['I need to find collaborators',['Recruiting volunteers','Hiring a first team']],
 ['I need to put on an event',['Special event permit','Event insurance','Vendor license','ABC banquet license']],
 ['I need to turn a side hustle into a business',['Choosing a structure','Registering a name','Taxes and IDs']],
 ['I need to get my product into stores',['Getting into stores','Distribution','Product launch']],
 ['I need to make it last',['Scaling up','Hiring a first team','Creating a budget']],
 ["I don't know who I need to talk to",[]]
];
const LANGS=['English','Spanish','Tagalog','Chinese','French'];const MORE_LANGS=['Vietnamese','Korean','Arabic'];
const ORDER={do:['Strategy and money','Events and community','People and operations','Design, web and tech','Marketing and communications','Law and policy','Building and space'],
 maze:['Plan it','Make it legal','Open a space','Fund it','Put on an event','Get seen','Grow it'],
 mmaze:['Plan it','Make it legal','Open a space','Put on an event','Fund it','Get seen','Grow it']};
window.FWD_LISTS={SKILLS:DO,INDUSTRIES:WHERE[0][1],CARE,MAZES:MAZE,SHOW_UP:SHOW[0][1],BEEN,NEEDS,LANGS,ORDER};
})();
