// quick OUT BOARDS RANGES...: equity all-in of every hand class against each range (1326 weights, a line each) over random boards, the same boards for all
#define main eq_main
#include "../vs-threebet/eq.c"
#undef main
int main(int c,char**v){init();int k=0;for(int b=0;b<52;b++)for(int a=0;a<b;a++){C[k][0]=a;C[k++][1]=b;}
 nr=c-3;for(int q=0;q<nr;q++){FILE*f=fopen(v[q+3],"r");for(int i=0;i<1326;i++)if(fscanf(f,"%f",&R[q][i])!=1)return 1;fclose(f);}
 static double n1[32][169],d1[32][169];srand48(1);
 for(int t=atoi(v[2]);t--;){U Z=0;for(int i=0;i<5;){int x=drand48()*52;U b=1ULL<<((x>>2)+16*(x&3));if(Z&b)continue;Z|=b;i++;}
  P p[1326];int n=0;for(int i=0;i<1326;i++){U h=1ULL<<((C[i][0]>>2)+16*(C[i][0]&3))|1ULL<<((C[i][1]>>2)+16*(C[i][1]&3));if(h&Z)continue;p[n].v=ev(h|Z);p[n++].i=i;}
  qsort(p,n,sizeof(P),cmp);
  for(int q=0;q<nr;q++){float*w=R[q];double tot=0,cd[52]={0},low=0,cl[52]={0};for(int k=0;k<n;k++){int i=p[k].i;tot+=w[i];cd[C[i][0]]+=w[i];cd[C[i][1]]+=w[i];}
   for(int k=0;k<n;){int e=k;double sm=0,cs[52]={0};while(e<n&&p[e].v==p[k].v){int i=p[e++].i;sm+=w[i];cs[C[i][0]]+=w[i];cs[C[i][1]]+=w[i];}
    for(int j=k;j<e;j++){int i=p[j].i,x=C[i][0],y=C[i][1],h=cls(x,y);n1[q][h]+=low-cl[x]-cl[y]+(sm-cs[x]-cs[y]+w[i])/2;d1[q][h]+=tot-cd[x]-cd[y]+w[i];}
    low+=sm;for(int j=k;j<e;j++){int i=p[j].i;cl[C[i][0]]+=w[i];cl[C[i][1]]+=w[i];}k=e;}}}
 FILE*o=fopen(v[1],"w");for(int q=0;q<nr;q++){for(int h=0;h<169;h++)fprintf(o,"%.4f ",d1[q][h]>0?n1[q][h]/d1[q][h]:0);fputc('\n',o);}fclose(o);return 0;}
