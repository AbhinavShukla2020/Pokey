// each OUT BOARDS: equity all-in of every hand class against every other class over random boards (169 lines of 169), the same boards for all, and how many combos meet
#define main eq_main
#include "../vs-threebet/eq.c"
#undef main
static double n2[169][169],d2[169][169];
int main(int c,char**v){init();int k=0;for(int b=0;b<52;b++)for(int a=0;a<b;a++){C[k][0]=a;C[k++][1]=b;}
 static int K[1326];for(int i=0;i<1326;i++)K[i]=cls(C[i][0],C[i][1]);srand48(2);
 for(int t=atoi(v[2]);t--;){U Z=0;for(int i=0;i<5;){int x=drand48()*52;U b=1ULL<<((x>>2)+16*(x&3));if(Z&b)continue;Z|=b;i++;}
  static U H[1326];static u V[1326];static int I[1326];int n=0;for(int i=0;i<1326;i++){U h=1ULL<<((C[i][0]>>2)+16*(C[i][0]&3))|1ULL<<((C[i][1]>>2)+16*(C[i][1]&3));if(h&Z)continue;H[n]=h;V[n]=ev(h|Z);I[n++]=K[i];}
  for(int i=0;i<n;i++)for(int j=0;j<i;j++){if(H[i]&H[j])continue;double w=V[i]>V[j]?1:V[i]<V[j]?0:.5;n2[I[i]][I[j]]+=w;d2[I[i]][I[j]]++;n2[I[j]][I[i]]+=1-w;d2[I[j]][I[i]]++;}}
 FILE*o=fopen(v[1],"w");for(int g=0;g<169;g++){for(int h=0;h<169;h++)fprintf(o,"%.4f %.0f ",d2[g][h]?n2[g][h]/d2[g][h]:0,d2[g][h]);fputc('\n',o);}fclose(o);return 0;}
